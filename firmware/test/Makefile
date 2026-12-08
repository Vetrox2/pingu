# Testy logiki firmware'u na komputerze: make -C firmware/test
CXX ?= g++
CXXFLAGS = -std=c++17 -Wall -Wextra -Werror -I../pingu
SRC = main.cpp $(wildcard test_*.cpp) $(wildcard ../pingu/*.cpp)

test: build/tests
	./build/tests

build/tests: $(SRC) $(wildcard ../pingu/*.h) check.h
	mkdir -p build
	$(CXX) $(CXXFLAGS) $(SRC) -o $@

clean:
	rm -rf build

.PHONY: test clean
